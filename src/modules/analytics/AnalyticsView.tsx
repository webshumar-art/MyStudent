import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  Download,
  RefreshCw,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import { apiFetch, getAuthToken } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { BarComparisonChart, LineTrendChart } from '../../components/charts/AnalyticsCharts.tsx';
import type { ComprehensiveAnalyticsData } from '../../types/mystudent.ts';

type RangePreset = '24h' | '7d' | '30d' | '90d' | '12m' | 'custom';
type AnalyticsSection =
  | 'all'
  | 'growth'
  | 'activity'
  | 'academic'
  | 'social'
  | 'gamification'
  | 'notifications';

function DeltaNote({ delta }: { delta: number | null }) {
  if (delta === null || delta === undefined) return null;
  const positive = delta > 0;
  const negative = delta < 0;
  return (
    <span
      className={`text-[11px] font-mono tabular-nums ${
        positive
          ? 'text-emerald-600 dark:text-emerald-400'
          : negative
          ? 'text-red-600 dark:text-red-400'
          : 'text-slate-400'
      }`}
    >
      {positive ? `+${delta}%` : `${delta}%`} vs periodo anterior
    </span>
  );
}

function MetricTile({
  label,
  value,
  sub,
  delta,
}: {
  label: string;
  value: string | number;
  sub?: string;
  delta?: number | null;
}) {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <p className="text-2xl font-display font-bold text-slate-900 dark:text-white tabular-nums">
        {typeof value === 'number' ? value.toLocaleString('es-ES') : value}
      </p>
      {(delta !== undefined && delta !== null) || sub ? (
        <div className="flex flex-wrap items-center gap-2">
          {delta !== undefined && delta !== null && <DeltaNote delta={delta} />}
          {sub && <span className="text-[11px] text-slate-500 dark:text-slate-400">{sub}</span>}
        </div>
      ) : null}
    </div>
  );
}

export function AnalyticsView({ embedded = false }: { embedded?: boolean }) {
  const { showToast } = useToast();
  const [range, setRange] = useState<RangePreset>('30d');
  const [startDate, setStartDate] = useState(() =>
    new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)
  );
  const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [section, setSection] = useState<AnalyticsSection>('all');
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [data, setData] = useState<ComprehensiveAnalyticsData | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ range });
      if (range === 'custom') {
        qs.set('startDate', startDate);
        qs.set('endDate', endDate);
      }
      const res = await apiFetch<{ analytics: ComprehensiveAnalyticsData }>(
        `/api/admin/analytics?${qs.toString()}`
      );
      setData(res.analytics);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudieron cargar las analíticas.', 'error');
    } finally {
      setLoading(false);
    }
  }, [range, startDate, endDate, showToast]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const token = await getAuthToken();
      const qs = new URLSearchParams({ range });
      if (range === 'custom') {
        qs.set('startDate', startDate);
        qs.set('endDate', endDate);
      }
      const resp = await fetch(`/api/admin/analytics/export?${qs.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!resp.ok) throw new Error('Error exportando CSV');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mystudent-analiticas-${range}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Informe CSV descargado.', 'success');
    } catch {
      showToast('No se pudo exportar el archivo CSV.', 'error');
    } finally {
      setExporting(false);
    }
  };

  if (loading && !data) {
    return <LoadingState rows={5} label="Calculando analíticas de plataforma" />;
  }

  if (!data) return null;

  const show = (key: AnalyticsSection) => section === 'all' || section === key;

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {!embedded ? (
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <BarChart3 className="w-6 h-6 text-blue-600" />
              <span>Analíticas de plataforma</span>
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Métricas agregadas y sin datos personales (Zero-PII): crecimiento, actividad, estudio, comunidad, gamificación y entregas.
            </p>
          </div>
        ) : (
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Analíticas detalladas
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Datos agregados en tiempo real directamente desde PostgreSQL de Supabase.
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0.5">
            {(['24h', '7d', '30d', '90d', '12m', 'custom'] as RangePreset[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setRange(p)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  range === p
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {p === 'custom' ? 'Personalizado' : p}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={loadAnalytics}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exporting ? 'Exportando...' : 'Exportar CSV'}</span>
          </button>
        </div>
      </div>

      {range === 'custom' && (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Desde</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Hasta</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
            />
          </div>
          <button
            type="button"
            onClick={loadAnalytics}
            className="rounded-lg bg-slate-900 dark:bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white"
          >
            Aplicar rango
          </button>
        </div>
      )}

      {/* Subsection Filter */}
      <div className="flex items-center gap-1 overflow-x-auto p-1 rounded-xl bg-slate-100 dark:bg-slate-800/70">
        {(
          [
            ['all', 'Todo'],
            ['growth', 'Crecimiento'],
            ['activity', 'Actividad'],
            ['academic', 'Académico'],
            ['social', 'Social'],
            ['gamification', 'Gamificación'],
            ['notifications', 'Notificaciones'],
          ] as Array<[AnalyticsSection, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSection(key)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
              section === key
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 1. Crecimiento */}
      {show('growth') && (
        <section className="space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-blue-600" />
            <span>Crecimiento y adquisición</span>
          </h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricTile label="Usuarios totales" value={data.growth.totalUsers} />
            <MetricTile
              label="Nuevos registros (periodo)"
              value={data.growth.newUsersPeriod}
              delta={data.growth.newUsersDeltaPercent}
            />
            <MetricTile
              label="Onboarding completado"
              value={`${data.growth.onboardingCompletionRate}%`}
              sub={`${data.growth.onboardingCompletedCount} estudiantes`}
            />
            <MetricTile
              label="Retención real D1 / D7"
              value={`${data.growth.retentionD1Percent}% / ${data.growth.retentionD7Percent}%`}
              sub={`${data.growth.totalInvitationUses} usos de invitación`}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                Registros y usuarios activos diarios
              </h3>
              <LineTrendChart
                data={data.timeSeries.map((pt) => ({
                  label: pt.label,
                  value: pt.registrations,
                  secondaryValue: pt.activeUsers,
                }))}
                primaryLabel="Nuevos registros"
                secondaryLabel="Activos académicos diarios"
              />
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                Embudo de onboarding (6 pasos)
              </h3>
              <BarComparisonChart
                items={data.growth.onboardingFunnel.map((f) => ({
                  label: `${f.step}. ${f.label}`,
                  value: f.usersCount,
                }))}
              />
            </div>
          </div>
        </section>
      )}

      {/* 2. Actividad */}
      {show('activity') && (
        <section className="space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-blue-600" />
            <span>Actividad y uso por módulos</span>
          </h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricTile label="DAU (24 horas)" value={data.activity.dau} />
            <MetricTile label="WAU (7 días)" value={data.activity.wau} />
            <MetricTile label="MAU (30 días)" value={data.activity.mau} />
            <MetricTile label="Stickiness (DAU/MAU)" value={`${data.activity.stickinessPercent}%`} />
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
              Adopción por módulo
            </h3>
            <BarComparisonChart
              items={data.activity.moduleUsage.map((m) => ({
                label: m.module,
                value: m.count,
              }))}
              barColor="#0EA5E9"
            />
          </div>
        </section>
      )}

      {/* 3. Académico */}
      {show('academic') && (
        <section className="space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-blue-600" />
            <span>Uso académico agregado (sin notas ni apuntes privados)</span>
          </h2>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <MetricTile
              label="Tareas creadas"
              value={data.academic.tasksCreatedPeriod}
              delta={data.academic.tasksCreatedDeltaPercent}
            />
            <MetricTile
              label="Tareas completadas"
              value={data.academic.tasksCompletedPeriod}
              delta={data.academic.tasksCompletedDeltaPercent}
            />
            <MetricTile label="Sesiones de estudio" value={data.academic.studySessionsPeriod} />
            <MetricTile
              label="Minutos de estudio"
              value={data.academic.studyMinutesPeriod}
              delta={data.academic.studyMinutesDeltaPercent}
            />
            <MetricTile
              label="Bloques en horario"
              value={data.academic.scheduleEntriesTotal}
              sub={`${data.academic.notesCreatedPeriod} apuntes en periodo`}
            />
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
              Evolución diaria de minutos de estudio y tareas creadas
            </h3>
            <LineTrendChart
              data={data.timeSeries.map((pt) => ({
                label: pt.label,
                value: pt.studyMinutes,
                secondaryValue: pt.tasksCreated,
              }))}
              primaryLabel="Minutos de estudio"
              secondaryLabel="Tareas creadas"
              primaryColor="#059669"
              secondaryColor="#2563EB"
            />
          </div>
        </section>
      )}

      {/* 4. Social */}
      {show('social') && (
        <section className="space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-600" />
            <span>Comunidad y colaboración (sin análisis de mensajes privados)</span>
          </h2>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <MetricTile
              label="Clases activas"
              value={data.social.totalClasses}
              sub={`+${data.social.classesCreatedPeriod} en periodo`}
            />
            <MetricTile
              label="Grupos de estudio"
              value={data.social.totalGroups}
              sub={`+${data.social.groupsCreatedPeriod} en periodo`}
            />
            <MetricTile
              label="Publicaciones"
              value={data.social.postsPeriod}
              delta={data.social.postsDeltaPercent}
            />
            <MetricTile
              label="Comentarios y reacciones"
              value={data.social.commentsPeriod + data.social.reactionsPeriod}
              sub={`${data.social.commentsPeriod} com · ${data.social.reactionsPeriod} reac`}
            />
            <MetricTile
              label="Encuestas y eventos"
              value={data.social.pollsTotal + data.social.communityEventsTotal}
              sub={`${data.social.friendshipsAccepted} amistades`}
            />
          </div>
        </section>
      )}

      {/* 5. Gamificación */}
      {show('gamification') && (
        <section className="space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Trophy className="w-4 h-4 text-blue-600" />
            <span>Gamificación y hábitos</span>
          </h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricTile label="XP acumulado total" value={data.gamification.totalXpDistributed} />
            <MetricTile label="Nivel medio" value={data.gamification.avgLevel} />
            <MetricTile
              label="Estudiantes con racha activa"
              value={data.gamification.usersWithStreak}
              sub={`Media: ${data.gamification.avgStreakDays} días`}
            />
            <MetricTile
              label="Racha máxima / Retos"
              value={`${data.gamification.maxStreakDays} d`}
              sub={`${data.gamification.challengesTotal} retos creados`}
            />
          </div>
        </section>
      )}

      {/* 6. Notificaciones */}
      {show('notifications') && (
        <section className="space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Bell className="w-4 h-4 text-blue-600" />
            <span>Notificaciones Push y Correo Electrónico</span>
          </h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricTile
              label="Suscripciones Push activas"
              value={data.notifications.activePushSubscriptions}
              sub={`${data.notifications.pushOptInUsers} usuarios opt-in`}
            />
            <MetricTile
              label="Push enviadas (periodo)"
              value={data.notifications.pushSentPeriod}
              sub={`${data.notifications.pushFailedPeriod} fallidas`}
            />
            <MetricTile
              label="Correos enviados (periodo)"
              value={data.notifications.emailsSentPeriod}
              sub={`${data.notifications.emailsFailedPeriod} fallidos`}
            />
            <MetricTile
              label="Correos omitidos (sin proveedor)"
              value={data.notifications.emailsSkippedUnconfigured}
              sub="Registrados como pendientes de proveedor"
            />
          </div>
        </section>
      )}
    </div>
  );
}
