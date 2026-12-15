import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  DoorOpen,
  Gamepad2,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Target,
  Trash2,
  Trophy,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Select } from '../../components/ui/FormControls.tsx';

interface StoreItemRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  priceCoins: number;
  isActive: boolean;
}

interface MissionRow {
  id: string;
  slug: string;
  title: string;
  description: string;
  frequency: string;
  actionType: string;
  targetCount: number;
  xpReward: number;
  isActive: boolean;
}

interface AchievementRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  conditionType: string;
  conditionTarget: number;
  xpReward: number;
}

interface ChallengeRow {
  id: string;
  title: string;
  metricType: string;
  targetValue: number;
  rewardXp: number;
  rewardCoins: number;
  status: string;
  creatorName: string | null;
}

export function AdminGamificationFullPanel() {
  const { showToast } = useToast();
  const [subTab, setSubTab] = useState<'store' | 'missions' | 'achievements' | 'challenges'>('store');
  const [loading, setLoading] = useState(true);
  const [storeItems, setStoreItems] = useState<StoreItemRow[]>([]);
  const [missions, setMissions] = useState<MissionRow[]>([]);
  const [achievements, setAchievements] = useState<AchievementRow[]>([]);
  const [challenges, setChallenges] = useState<ChallengeRow[]>([]);

  const [newItem, setNewItem] = useState({
    name: '',
    description: '',
    category: 'BADGE',
    priceCoins: 100,
  });

  const [newMission, setNewMission] = useState({
    title: '',
    description: '',
    frequency: 'DAILY',
    actionType: 'COMPLETE_TASK',
    targetCount: 3,
    xpReward: 40,
  });

  const [newAchievement, setNewAchievement] = useState({
    name: '',
    description: '',
    conditionType: 'TASKS_COMPLETED',
    conditionTarget: 10,
    xpReward: 100,
  });

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        storeItems?: StoreItemRow[];
        missions?: MissionRow[];
        achievements?: AchievementRow[];
        challenges?: ChallengeRow[];
      }>('/api/admin/gamification/catalog');
      setStoreItems(res.storeItems || []);
      setMissions(res.missions || []);
      setAchievements(res.achievements || []);
      setChallenges(res.challenges || []);
    } catch {
      showToast('No se pudo cargar el catálogo de gamificación.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const handleCreateStoreItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItem.name.trim()) return;
    try {
      await apiFetch('/api/admin/gamification/store', {
        method: 'POST',
        body: JSON.stringify(newItem),
      });
      setNewItem({ name: '', description: '', category: 'BADGE', priceCoins: 100 });
      showToast('Artículo creado en la tienda.', 'success');
      void loadCatalog();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al crear artículo.', 'error');
    }
  };

  const handleToggleStoreItem = async (item: StoreItemRow) => {
    try {
      await apiFetch(`/api/admin/gamification/store/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !item.isActive }),
      });
      void loadCatalog();
    } catch {
      showToast('Error al actualizar artículo.', 'error');
    }
  };

  const handleDeleteStoreItem = async (id: string) => {
    try {
      await apiFetch(`/api/admin/gamification/store/${id}`, { method: 'DELETE' });
      void loadCatalog();
    } catch {
      showToast('No se pudo eliminar el artículo.', 'error');
    }
  };

  const handleCreateMission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMission.title.trim()) return;
    try {
      await apiFetch('/api/admin/gamification/missions', {
        method: 'POST',
        body: JSON.stringify(newMission),
      });
      setNewMission({
        title: '',
        description: '',
        frequency: 'DAILY',
        actionType: 'COMPLETE_TASK',
        targetCount: 3,
        xpReward: 40,
      });
      showToast('Misión creada correctamente.', 'success');
      void loadCatalog();
    } catch {
      showToast('Error al crear misión.', 'error');
    }
  };

  const handleCreateAchievement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAchievement.name.trim()) return;
    try {
      await apiFetch('/api/admin/gamification/achievements', {
        method: 'POST',
        body: JSON.stringify(newAchievement),
      });
      setNewAchievement({
        name: '',
        description: '',
        conditionType: 'TASKS_COMPLETED',
        conditionTarget: 10,
        xpReward: 100,
      });
      showToast('Logro añadido.', 'success');
      void loadCatalog();
    } catch {
      showToast('Error al crear logro.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-3xl ms-surface p-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-600 dark:text-amber-400">
            <Trophy className="w-4 h-4" />
            <span>Economía, Tienda, Misiones y Logros</span>
          </div>
          <h2 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">
            Gestión total de gamificación
          </h2>
        </div>

        <div
          className="flex flex-wrap items-center gap-5 border-b border-[var(--ms-border-subtle)]"
          role="tablist"
        >
          {(
            [
              ['store', 'Tienda de monedas', ShoppingBag],
              ['missions', 'Misiones', Target],
              ['achievements', 'Logros', Award],
              ['challenges', 'Retos activos', Trophy],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = subTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubTab(id)}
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
      </div>

      {loading ? (
        <LoadingState rows={4} label="Cargando gamificación" />
      ) : (
        <>
          {subTab === 'store' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={handleCreateStoreItem}
                className="lg:col-span-4 rounded-3xl ms-surface p-5 space-y-3 text-xs h-fit"
              >
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Nuevo artículo de tienda
                </h3>
                <input
                  type="text"
                  required
                  placeholder="Nombre del artículo"
                  value={newItem.name}
                  onChange={(e) => setNewItem((p) => ({ ...p, name: e.target.value }))}
                  className="w-full rounded-xl ms-surface-inset px-3 py-2"
                />
                <input
                  type="text"
                  placeholder="Descripción breve"
                  value={newItem.description}
                  onChange={(e) => setNewItem((p) => ({ ...p, description: e.target.value }))}
                  className="w-full rounded-xl ms-surface-inset px-3 py-2"
                />
                <div className="grid grid-cols-2 gap-2">
                  <Select
                    value={newItem.category}
                    onChange={(val) => setNewItem((p) => ({ ...p, category: val }))}
                    options={[
                      { value: 'FRAME', label: 'Marco' },
                      { value: 'BADGE', label: 'Insignia' },
                      { value: 'THEME', label: 'Tema' },
                      { value: 'DECORATION', label: 'Decoración' },
                    ]}
                  />
                  <input
                    type="number"
                    min={0}
                    value={newItem.priceCoins}
                    onChange={(e) =>
                      setNewItem((p) => ({ ...p, priceCoins: Number(e.target.value || 0) }))
                    }
                    className="rounded-xl ms-surface-inset px-3 py-2 tabular-nums"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full rounded-xl bg-blue-600 text-white py-2.5 font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Añadir a la tienda</span>
                </button>
              </form>

              <div className="lg:col-span-8 rounded-3xl ms-surface p-5 space-y-3 text-xs">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Catálogo actual ({storeItems.length})
                </h3>
                <div className="divide-y divide-slate-200/60 dark:divide-white/10">
                  {storeItems.map((item) => (
                    <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {item.name}{' '}
                          <span className="font-mono text-[11px] text-slate-400">
                            · {item.category}
                          </span>
                        </p>
                        <p className="text-slate-500">{item.description}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono font-bold tabular-nums text-amber-600">
                          {item.priceCoins} monedas
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleToggleStoreItem(item)}
                          className={`rounded-lg px-2.5 py-1 font-semibold ${
                            item.isActive
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                          }`}
                        >
                          {item.isActive ? 'Activo' : 'Oculto'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteStoreItem(item.id)}
                          className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {subTab === 'missions' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={handleCreateMission}
                className="lg:col-span-4 rounded-3xl ms-surface p-5 space-y-3 text-xs h-fit"
              >
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Nueva misión
                </h3>
                <input
                  type="text"
                  required
                  placeholder="Título"
                  value={newMission.title}
                  onChange={(e) => setNewMission((p) => ({ ...p, title: e.target.value }))}
                  className="w-full rounded-xl ms-surface-inset px-3 py-2"
                />
                <input
                  type="text"
                  placeholder="Descripción"
                  value={newMission.description}
                  onChange={(e) => setNewMission((p) => ({ ...p, description: e.target.value }))}
                  className="w-full rounded-xl ms-surface-inset px-3 py-2"
                />
                <div className="grid grid-cols-2 gap-2">
                  <Select
                    value={newMission.frequency}
                    onChange={(val) => setNewMission((p) => ({ ...p, frequency: val }))}
                    options={[
                      { value: 'DAILY', label: 'Diaria' },
                      { value: 'WEEKLY', label: 'Semanal' },
                      { value: 'SPECIAL', label: 'Especial' },
                    ]}
                  />
                  <Select
                    value={newMission.actionType}
                    onChange={(val) => setNewMission((p) => ({ ...p, actionType: val }))}
                    options={[
                      { value: 'COMPLETE_TASK', label: 'Completar tareas' },
                      { value: 'CREATE_NOTE', label: 'Crear apuntes' },
                      { value: 'ORGANIZE_CALENDAR', label: 'Organizar calendario' },
                      { value: 'RECORD_GRADE', label: 'Registrar notas' },
                      { value: 'JOIN_CLASS', label: 'Unirse a clase' },
                    ]}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={1}
                    value={newMission.targetCount}
                    onChange={(e) =>
                      setNewMission((p) => ({ ...p, targetCount: Number(e.target.value || 1) }))
                    }
                    className="rounded-xl ms-surface-inset px-3 py-2 tabular-nums"
                    placeholder="Objetivo"
                  />
                  <input
                    type="number"
                    min={5}
                    value={newMission.xpReward}
                    onChange={(e) =>
                      setNewMission((p) => ({ ...p, xpReward: Number(e.target.value || 10) }))
                    }
                    className="rounded-xl ms-surface-inset px-3 py-2 tabular-nums"
                    placeholder="XP"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full rounded-xl bg-blue-600 text-white py-2.5 font-semibold"
                >
                  Crear misión
                </button>
              </form>

              <div className="lg:col-span-8 rounded-3xl ms-surface p-5 space-y-2 text-xs">
                {missions.map((m) => (
                  <div
                    key={m.id}
                    className="py-2.5 border-b border-slate-200/60 dark:border-white/10 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {m.title} <span className="text-slate-400">· {m.frequency}</span>
                      </p>
                      <p className="text-slate-500">
                        {m.actionType} × {m.targetCount} · +{m.xpReward} XP
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/gamification/missions/${m.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ isActive: !m.isActive }),
                          });
                          void loadCatalog();
                        }}
                        className="rounded-lg ms-surface-inset px-2.5 py-1 font-semibold"
                      >
                        {m.isActive ? 'Activa' : 'Pausada'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/gamification/missions/${m.id}`, {
                            method: 'DELETE',
                          });
                          void loadCatalog();
                        }}
                        className="rounded-lg p-1.5 text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {subTab === 'achievements' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={handleCreateAchievement}
                className="lg:col-span-4 rounded-3xl ms-surface p-5 space-y-3 text-xs h-fit"
              >
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Nuevo logro
                </h3>
                <input
                  type="text"
                  required
                  placeholder="Nombre del logro"
                  value={newAchievement.name}
                  onChange={(e) => setNewAchievement((p) => ({ ...p, name: e.target.value }))}
                  className="w-full rounded-xl ms-surface-inset px-3 py-2"
                />
                <input
                  type="text"
                  placeholder="Descripción"
                  value={newAchievement.description}
                  onChange={(e) =>
                    setNewAchievement((p) => ({ ...p, description: e.target.value }))
                  }
                  className="w-full rounded-xl ms-surface-inset px-3 py-2"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={1}
                    value={newAchievement.conditionTarget}
                    onChange={(e) =>
                      setNewAchievement((p) => ({
                        ...p,
                        conditionTarget: Number(e.target.value || 1),
                      }))
                    }
                    className="rounded-xl ms-surface-inset px-3 py-2 tabular-nums"
                  />
                  <input
                    type="number"
                    min={10}
                    value={newAchievement.xpReward}
                    onChange={(e) =>
                      setNewAchievement((p) => ({ ...p, xpReward: Number(e.target.value || 50) }))
                    }
                    className="rounded-xl ms-surface-inset px-3 py-2 tabular-nums"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full rounded-xl bg-blue-600 text-white py-2.5 font-semibold"
                >
                  Crear logro
                </button>
              </form>

              <div className="lg:col-span-8 rounded-3xl ms-surface p-5 space-y-2 text-xs">
                {achievements.map((a) => (
                  <div
                    key={a.id}
                    className="py-2.5 border-b border-slate-200/60 dark:border-white/10 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{a.name}</p>
                      <p className="text-slate-500">
                        {a.description} · +{a.xpReward} XP
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/gamification/achievements/${a.id}`, {
                          method: 'DELETE',
                        });
                        void loadCatalog();
                      }}
                      className="rounded-lg p-1.5 text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {subTab === 'challenges' && (
            <div className="rounded-3xl ms-surface p-5 space-y-3 text-xs">
              {challenges.length === 0 ? (
                <EmptyState icon={<Trophy className="w-5 h-5" />} title="Sin retos registrados" description="No hay retos entre usuarios." />
              ) : (
                challenges.map((c) => (
                  <div
                    key={c.id}
                    className="py-2.5 border-b border-slate-200/60 dark:border-white/10 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {c.title} · <span className="font-mono">{c.status}</span>
                      </p>
                      <p className="text-slate-500">
                        Creador: {c.creatorName || 'Estudiante'} · Objetivo: {c.targetValue}{' '}
                        {c.metricType}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {c.status === 'ACTIVE' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/gamification/challenges/${c.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ status: 'CANCELLED' }),
                            });
                            void loadCatalog();
                          }}
                          className="rounded-lg ms-surface-inset px-2.5 py-1 text-amber-600 font-semibold"
                        >
                          Cancelar reto
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/gamification/challenges/${c.id}`, {
                            method: 'DELETE',
                          });
                          void loadCatalog();
                        }}
                        className="rounded-lg p-1.5 text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

interface HideSeekAdminRoom {
  roomId: string;
  mode: string;
  visibility: string;
  phase: string;
  hostProfileId: string;
  maxPlayers: number;
  createdAt: string;
  players: Array<{
    profileId: string;
    displayName: string;
    ready: boolean;
    isHost: boolean;
    connected: boolean;
  }>;
}

export function AdminHideSeekPanel() {
  const { showToast } = useToast();
  const [rooms, setRooms] = useState<HideSeekAdminRoom[]>([]);
  const [loading, setLoading] = useState(true);

  const loadRooms = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ rooms?: HideSeekAdminRoom[] }>('/api/admin/hide-and-seek/rooms');
      setRooms(res.rooms || []);
    } catch {
      setRooms([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRooms();
  }, [loadRooms]);

  const kickPlayer = async (roomId: string, targetUserId: string) => {
    try {
      await apiFetch(`/api/admin/hide-and-seek/rooms/${roomId}/kick`, {
        method: 'POST',
        body: JSON.stringify({ targetUserId }),
      });
      showToast('Jugador expulsado de Hide & Seek 3D.', 'success');
      void loadRooms();
    } catch {
      showToast('No se pudo expulsar al jugador.', 'error');
    }
  };

  const closeRoom = async (roomId: string) => {
    try {
      await apiFetch(`/api/admin/hide-and-seek/rooms/${roomId}`, { method: 'DELETE' });
      showToast('Sala de Hide & Seek cerrada.', 'success');
      void loadRooms();
    } catch {
      showToast('No se pudo cerrar la sala.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-3xl ms-surface p-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-violet-600 dark:text-violet-400">
            <Gamepad2 className="w-4 h-4" />
            <span>Hide & Seek 3D · Salas en tiempo real</span>
          </div>
          <h2 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">
            Supervisión de partidas 3D activas ({rooms.length})
          </h2>
        </div>
        <button
          type="button"
          onClick={() => void loadRooms()}
          className="rounded-2xl ms-surface-inset px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Actualizar salas</span>
        </button>
      </div>

      {loading ? (
        <LoadingState rows={3} label="Cargando salas de Hide & Seek 3D" />
      ) : rooms.length === 0 ? (
        <EmptyState
          icon={<Gamepad2 className="w-5 h-5" />}
          title="No hay salas activas en Hide & Seek 3D"
          description="Cuando los jugadores creen salas públicas o privadas aparecerán aquí en directo para moderación y cierre administrativo."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {rooms.map((r) => (
            <div key={r.roomId} className="rounded-3xl ms-surface p-5 space-y-3 text-xs">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-[11px] text-slate-500">
                    {r.mode} · {r.visibility} · {r.phase}
                  </p>
                  <p className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    Sala {r.roomId.slice(0, 8)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void closeRoom(r.roomId)}
                  className="rounded-xl bg-rose-600 px-3 py-1.5 text-white font-semibold hover:bg-rose-700"
                >
                  Cerrar sala
                </button>
              </div>
              <div className="space-y-1.5 pt-2 border-t border-slate-200/60 dark:border-white/10">
                {r.players.map((p) => (
                  <div key={p.profileId} className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {p.displayName} {p.isHost ? '(Host)' : ''} ·{' '}
                      {p.connected ? 'Conectado' : 'Reserva'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void kickPlayer(r.roomId, p.profileId)}
                      className="text-rose-600 hover:underline inline-flex items-center gap-1"
                    >
                      <DoorOpen className="w-3 h-3" />
                      <span>Expulsar</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function AdminAcademicOversightPanel() {
  const { showToast } = useToast();
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [kind, setKind] = useState<'tasks' | 'notes' | 'exams' | 'subjects'>('tasks');
  const [data, setData] = useState<{
    subjects: Array<{ id: string; ownerName: string | null; name: string; teacher: string }>;
    tasks: Array<{ id: string; ownerName: string | null; title: string; status: string; priority: string }>;
    exams: Array<{ id: string; ownerName: string | null; title: string; examDate: string; prepStatus: string }>;
    notes: Array<{ id: string; ownerName: string | null; title: string; category: string; visibility: string }>;
  }>({ subjects: [], tasks: [], exams: [], notes: [] });

  const loadRecords = useCallback(async () => {
    setLoading(true);
    try {
      const qs = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
      const res = await apiFetch<typeof data>(`/api/admin/academic/records${qs}`);
      setData({
        subjects: res.subjects || [],
        tasks: res.tasks || [],
        exams: res.exams || [],
        notes: res.notes || [],
      });
    } catch {
      showToast('No se pudieron cargar registros académicos.', 'error');
    } finally {
      setLoading(false);
    }
  }, [query, showToast]);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  return (
    <div className="space-y-6">
      <div className="rounded-3xl ms-surface p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
              <BookOpen className="w-4 h-4" />
              <span>Supervisión Académica Global</span>
            </div>
            <h2 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">
              Asignaturas, tareas, exámenes y apuntes de estudiantes
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar título o estudiante..."
                className="rounded-xl ms-surface-inset pl-8 pr-3 py-2 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadRecords()}
              className="rounded-xl ms-surface-inset px-3 py-2 text-xs font-semibold"
            >
              Buscar
            </button>
          </div>
        </div>

        <div
          className="flex flex-wrap items-center gap-5 border-b border-[var(--ms-border-subtle)]"
          role="tablist"
        >
          {(
            [
              ['tasks', `Tareas (${data.tasks.length})`],
              ['notes', `Apuntes (${data.notes.length})`],
              ['exams', `Exámenes (${data.exams.length})`],
              ['subjects', `Asignaturas (${data.subjects.length})`],
            ] as const
          ).map(([id, label]) => {
            const active = kind === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setKind(id)}
                className={`relative inline-flex items-center pb-2.5 pt-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-[var(--ms-electric)]'
                    : 'text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]'
                }`}
              >
                <span>{label}</span>
                {active && (
                  <span className="pointer-events-none absolute left-0 right-0 -bottom-px h-[2px] rounded-full bg-[var(--ms-electric)]" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <LoadingState rows={4} label="Cargando registros académicos" />
      ) : (
        <div className="rounded-3xl ms-surface p-5 space-y-2 text-xs">
          {kind === 'tasks' &&
            data.tasks.map((t) => (
              <div
                key={t.id}
                className="py-2.5 border-b border-slate-200/60 dark:border-white/10 flex items-center justify-between gap-3"
              >
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">{t.title}</p>
                  <p className="text-slate-500">
                    {t.ownerName || 'Usuario'} · {t.status} · Prioridad {t.priority}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/admin/academic/tasks/${t.id}`, { method: 'DELETE' });
                    void loadRecords();
                  }}
                  className="rounded-lg p-1.5 text-rose-500"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}

          {kind === 'notes' &&
            data.notes.map((n) => (
              <div
                key={n.id}
                className="py-2.5 border-b border-slate-200/60 dark:border-white/10 flex items-center justify-between gap-3"
              >
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">{n.title}</p>
                  <p className="text-slate-500">
                    {n.ownerName || 'Usuario'} · {n.category} · {n.visibility}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/admin/academic/notes/${n.id}`, { method: 'DELETE' });
                    void loadRecords();
                  }}
                  className="rounded-lg p-1.5 text-rose-500"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}

          {kind === 'exams' &&
            data.exams.map((e) => (
              <div
                key={e.id}
                className="py-2.5 border-b border-slate-200/60 dark:border-white/10 flex items-center justify-between gap-3"
              >
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">{e.title}</p>
                  <p className="text-slate-500 tabular-nums">
                    {e.ownerName || 'Usuario'} · {new Date(e.examDate).toLocaleDateString('es-ES')} ·{' '}
                    {e.prepStatus}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/admin/academic/exams/${e.id}`, { method: 'DELETE' });
                    void loadRecords();
                  }}
                  className="rounded-lg p-1.5 text-rose-500"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}

          {kind === 'subjects' &&
            data.subjects.map((s) => (
              <div
                key={s.id}
                className="py-2.5 border-b border-slate-200/60 dark:border-white/10 flex items-center justify-between gap-3"
              >
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">{s.name}</p>
                  <p className="text-slate-500">
                    {s.ownerName || 'Usuario'} · Docente: {s.teacher || 'No especificado'}
                  </p>
                </div>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
