import { BarChart3, CheckCircle2, FileText, GraduationCap } from 'lucide-react';
import { EmptyState } from '../../components/ui/EmptyState.tsx';

export interface AnalyticsData {
  tasks: {
    total: number;
    completed: number;
    inProgress: number;
    pending: number;
    completionRate: number;
  };
  notesCount: number;
  examsCount: number;
  subjectProgress: Array<{
    id: string;
    name: string;
    color: string;
    totalTasks: number;
    completedTasks: number;
    notesCount: number;
    averageOnTen: number | null;
  }>;
  gradeEvolution: Array<{
    id: string;
    label: string;
    date: string;
    scoreOnTen: number;
  }>;
}

export function AcademicAnalytics({
  analytics,
  onJumpTab,
}: {
  analytics: AnalyticsData | null;
  onJumpTab: (tab: string) => void;
}) {
  if (!analytics) return null;

  const { tasks, subjectProgress, gradeEvolution } = analytics;

  // Build SVG line chart coordinates for real grade evolution
  const chartW = 560;
  const chartH = 180;
  const padX = 32;
  const padY = 20;
  const plotW = chartW - padX * 2;
  const plotH = chartH - padY * 2;

  const points = gradeEvolution.map((g, idx) => {
    const x =
      gradeEvolution.length === 1
        ? padX + plotW / 2
        : padX + (idx / (gradeEvolution.length - 1)) * plotW;
    const y = padY + plotH - (Math.min(10, Math.max(0, g.scoreOnTen)) / 10) * plotH;
    return { ...g, x, y };
  });

  const polylineStr = points.map((p) => `${p.x},${p.y}`).join(' ');

  return (
    <div className="space-y-6">
      {/* Top Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Finalización de tareas</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {tasks.completionRate}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {tasks.completed} de {tasks.total} completadas
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Tareas pendientes</span>
            <BarChart3 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {tasks.pending + tasks.inProgress}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {tasks.inProgress} en progreso · {tasks.pending} pendientes
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Apuntes guardados</span>
            <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {analytics.notesCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Biblioteca personal</p>
        </div>

        <div className="glass-panel rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Exámenes registrados</span>
            <GraduationCap className="w-4 h-4 text-slate-600 dark:text-slate-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {analytics.examsCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Evaluaciones totales</p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Grade Evolution Chart */}
        <section className="lg:col-span-7 glass-panel rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Evolución de calificaciones
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Notas normalizadas sobre 10 en orden cronológico
              </p>
            </div>
            <button
              type="button"
              onClick={() => onJumpTab('grades')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              Registrar nota
            </button>
          </div>

          {gradeEvolution.length === 0 ? (
            <EmptyState
              icon={<BarChart3 className="w-5 h-5" />}
              title="Sin calificaciones registradas"
              description="Registra tus notas reales para visualizar la evolución de tu rendimiento."
              actionLabel="Añadir calificación"
              onAction={() => onJumpTab('grades')}
            />
          ) : (
            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="w-full min-w-[420px] h-48"
                role="img"
                aria-label="Gráfico de evolución de calificaciones"
              >
                {[0, 2.5, 5, 7.5, 10].map((val) => {
                  const y = padY + plotH - (val / 10) * plotH;
                  return (
                    <g key={val}>
                      <line
                        x1={padX}
                        y1={y}
                        x2={chartW - padX}
                        y2={y}
                        stroke="currentColor"
                        className="text-slate-200 dark:text-slate-800"
                        strokeDasharray="3 3"
                      />
                      <text
                        x={6}
                        y={y + 4}
                        fontSize="10"
                        className="fill-slate-400 font-mono"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}
                {points.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="#2563EB"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={polylineStr}
                  />
                )}
                {points.map((p) => (
                  <g key={p.id}>
                    <circle cx={p.x} cy={p.y} r="4.5" fill="#2563EB" />
                    <text
                      x={p.x}
                      y={p.y - 10}
                      textAnchor="middle"
                      fontSize="10"
                      className="fill-slate-700 dark:fill-slate-200 font-mono font-semibold"
                    >
                      {p.scoreOnTen}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
          )}
        </section>

        {/* Progress by Subject */}
        <section className="lg:col-span-5 glass-panel rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Progreso por asignatura
            </h3>
            <button
              type="button"
              onClick={() => onJumpTab('subjects')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              Ver asignaturas
            </button>
          </div>

          {subjectProgress.length === 0 ? (
            <EmptyState
              icon={<GraduationCap className="w-5 h-5" />}
              title="Aún no tienes asignaturas"
              description="Crea tus asignaturas para ver el desglose de tareas, apuntes y media."
              actionLabel="Crear asignatura"
              onAction={() => onJumpTab('subjects')}
            />
          ) : (
            <div className="space-y-4">
              {subjectProgress.map((sp) => {
                const pct =
                  sp.totalTasks > 0 ? Math.round((sp.completedTasks / sp.totalTasks) * 100) : 0;
                return (
                  <div key={sp.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: sp.color }}
                        />
                        <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {sp.name}
                        </span>
                      </div>
                      <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                        {sp.averageOnTen !== null ? `Media ${sp.averageOnTen}` : 'Sin notas'} ·{' '}
                        {sp.completedTasks}/{sp.totalTasks} tareas
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-200/70 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${pct}%`, backgroundColor: sp.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
