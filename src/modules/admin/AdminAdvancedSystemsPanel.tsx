import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Briefcase,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Flame,
  Globe,
  Lock,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  Sparkles,
  Target,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';

interface AdvancedOverview {
  activeRooms: any[];
  recentMatches: any[];
  allQuizzes: any[];
  eventsList: any[];
  qaReportsList: any[];
  allSeasons: any[];
  allMissions: any[];
  portReports: any[];
  exResources: any[];
  exReports: any[];
}

export const AdminAdvancedSystemsPanel: React.FC = () => {
  const { addToast } = useToast();
  const [data, setData] = useState<AdvancedOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'QUIZ_ARENA' | 'SEASONS' | 'MISSIONS' | 'PORTFOLIO' | 'EXCHANGE'>('QUIZ_ARENA');

  const fetchData = useCallback(async () => {
    try {
      const res = await apiFetch<AdvancedOverview>('/api/admin/advanced/overview');
      if (res) {
        setData(res);
      }
    } catch (err) {
      console.error('Error fetching admin advanced:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Quiz Arena action: Close room
  const handleCloseRoom = async (roomId: string) => {
    try {
      await apiFetch(`/api/admin/advanced/quiz-arena/rooms/${roomId}`, { method: 'DELETE' });
      addToast('Sala cerrada por moderación', 'info');
      fetchData();
    } catch {
      addToast('Error al cerrar sala', 'error');
    }
  };

  // Seasons action: Finalize
  const handleFinalizeSeason = async (seasonId: string) => {
    if (!confirm('¿Seguro que deseas finalizar esta temporada y otorgar las recompensas finales?')) return;
    try {
      await apiFetch(`/api/admin/advanced/seasons/${seasonId}/finalize`, { method: 'POST' });
      addToast('Temporada finalizada correctamente', 'success');
      fetchData();
    } catch {
      addToast('Error al finalizar temporada', 'error');
    }
  };

  // Missions action: Toggle active
  const handleToggleMission = async (missionId: string, currentActive: boolean) => {
    try {
      await apiFetch(`/api/admin/advanced/missions/${missionId}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !currentActive }),
      });
      addToast('Estado de la misión actualizado', 'success');
      fetchData();
    } catch {
      addToast('Error al actualizar misión', 'error');
    }
  };

  // Exchange action: Takedown resource
  const handleTakedownResource = async (resourceId: string, status: string) => {
    try {
      await apiFetch(`/api/admin/advanced/resource-exchange/resources/${resourceId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, note: 'Moderado por administración' }),
      });
      addToast('Estado del recurso actualizado', 'success');
      fetchData();
    } catch {
      addToast('Error al moderar recurso', 'error');
    }
  };

  if (loading && !data) {
    return (
      <div className="min-h-[300px] flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Sub Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setActiveTab('QUIZ_ARENA')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
            activeTab === 'QUIZ_ARENA'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          Quiz Arena Arcade
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('SEASONS')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
            activeTab === 'SEASONS'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          Temporadas
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('MISSIONS')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
            activeTab === 'MISSIONS'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          Misiones Dinámicas
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('EXCHANGE')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
            activeTab === 'EXCHANGE'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          Biblioteca y Recursos
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('PORTFOLIO')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
            activeTab === 'PORTFOLIO'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          Portfolios Reportados
        </button>
      </div>

      {/* 1: QUIZ ARENA */}
      {activeTab === 'QUIZ_ARENA' && (
        <div className="flex flex-col gap-6">
          {/* Active Rooms */}
          <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-3">
            <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-indigo-600" />
              Salas Multijugador Activas ({data?.activeRooms?.length || 0})
            </h3>
            {data?.activeRooms?.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">No hay salas abiertas en este instante.</p>
            ) : (
              <div className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {data?.activeRooms?.map((r) => (
                  <div key={r.room.id} className="py-2.5 flex items-center justify-between">
                    <div>
                      <span className="font-bold font-mono text-indigo-600 mr-2">[{r.room.code}]</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">{r.room.title}</span>
                      <span className="text-slate-400 ml-2">· Quiz: {r.quizTitle} · Host: {r.hostName}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCloseRoom(r.room.id)}
                      className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 font-semibold text-[11px]"
                    >
                      Terminar Sala
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Quizzes catalog list */}
          <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-3">
            <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-teal-600" />
              Catálogo de Quizzes ({data?.allQuizzes?.length || 0})
            </h3>
            <div className="max-h-64 overflow-y-auto flex flex-col divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {data?.allQuizzes?.map((item) => (
                <div key={item.quiz.id} className="py-2 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${item.quiz.isOfficial ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>
                      {item.quiz.isOfficial ? 'OFICIAL' : 'COMUNIDAD'}
                    </span>
                    <span className="font-bold text-slate-800 dark:text-slate-200">{item.quiz.title}</span>
                    <span className="text-slate-400">· {item.quiz.subject}</span>
                  </div>
                  <span className="text-slate-500 font-mono text-[11px]">{item.quiz.playCount} partidas</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 2: SEASONS */}
      {activeTab === 'SEASONS' && (
        <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-4">
          <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-500" />
            Control de Temporadas
          </h3>
          <div className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {data?.allSeasons?.map((s) => (
              <div key={s.id} className="py-3 flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-slate-900 dark:text-white">
                      Temporada {s.number}: {s.title}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${s.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
                      {s.status}
                    </span>
                  </div>
                  <span className="text-slate-400 text-[11px]">
                    {new Date(s.startsAt).toLocaleDateString()} — {new Date(s.endsAt).toLocaleDateString()} · Temática: {s.theme}
                  </span>
                </div>

                {s.status === 'ACTIVE' && (
                  <button
                    type="button"
                    onClick={() => handleFinalizeSeason(s.id)}
                    className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold text-xs"
                  >
                    Finalizar y Entregar Premios
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3: MISSIONS */}
      {activeTab === 'MISSIONS' && (
        <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-4">
          <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <Target className="w-4 h-4 text-indigo-600" />
            Misiones Dinámicas Activas ({data?.allMissions?.length || 0})
          </h3>
          <div className="max-h-80 overflow-y-auto flex flex-col divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {data?.allMissions?.map((m) => (
              <div key={m.id} className="py-2.5 flex items-center justify-between">
                <div className="flex flex-col">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-800 dark:text-slate-200">{m.title}</span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-mono text-slate-500 uppercase">
                      {m.frequency}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400">{m.description}</span>
                </div>

                <button
                  type="button"
                  onClick={() => handleToggleMission(m.id, m.isActive)}
                  className={`px-3 py-1 rounded-lg font-bold text-xs ${
                    m.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {m.isActive ? 'Activa' : 'Inactiva'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4: EXCHANGE */}
      {activeTab === 'EXCHANGE' && (
        <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-4">
          <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-sky-600" />
            Recursos Publicados ({data?.exResources?.length || 0})
          </h3>
          <div className="max-h-80 overflow-y-auto flex flex-col divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {data?.exResources?.map((item) => (
              <div key={item.resource.id} className="py-2.5 flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-800 dark:text-slate-200">{item.resource.title}</span>
                    <span className="text-[10px] font-mono uppercase text-slate-400">({item.resource.resourceType})</span>
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${item.resource.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                      {item.resource.status}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400">Por {item.authorName} · {item.resource.downloadsCount} descargas</span>
                </div>

                <div className="flex items-center gap-2">
                  {item.resource.status === 'ACTIVE' ? (
                    <button
                      type="button"
                      onClick={() => handleTakedownResource(item.resource.id, 'TAKEN_DOWN')}
                      className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 font-semibold text-[11px]"
                    >
                      Retirar
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleTakedownResource(item.resource.id, 'ACTIVE')}
                      className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold text-[11px]"
                    >
                      Restaurar
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5: PORTFOLIO */}
      {activeTab === 'PORTFOLIO' && (
        <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-4">
          <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-500" />
            Reportes de Portfolios ({data?.portReports?.length || 0})
          </h3>
          {data?.portReports?.length === 0 ? (
            <p className="text-xs text-slate-400 py-2">No hay reportes de portfolios pendientes.</p>
          ) : (
            <div className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {data?.portReports?.map((r) => (
                <div key={r.report.id} className="py-2.5 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-800 dark:text-slate-200">Portfolio: {r.alias}</span>
                    <p className="text-slate-500 text-[11px]">Motivo: {r.report.reason}</p>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-slate-100 text-slate-600">
                    {r.report.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
