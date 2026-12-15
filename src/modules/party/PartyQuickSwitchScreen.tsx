import { Suspense, lazy } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  FileText,
  Mic,
  MicOff,
} from 'lucide-react';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { ClassroomQuickSwitchView } from './ClassroomQuickSwitchView.tsx';
import type { PartyQuickSwitchSettings } from '../../types/party.ts';

const DashboardView = lazy(() =>
  import('../dashboard/DashboardView.tsx').then((m) => ({ default: m.DashboardView }))
);
const StudyHubView = lazy(() =>
  import('../study/StudyHubView.tsx').then((m) => ({ default: m.StudyHubView }))
);
const CommunityHubView = lazy(() =>
  import('../community/CommunityHubView.tsx').then((m) => ({ default: m.CommunityHubView }))
);
const CalendarHubView = lazy(() =>
  import('../calendar/CalendarHubView.tsx').then((m) => ({ default: m.CalendarHubView }))
);

interface PartyQuickSwitchScreenProps {
  settings: PartyQuickSwitchSettings;
  inActiveVoice: boolean;
  voiceMuted: boolean;
  onToggleVoiceMute: () => void;
  onReturn: () => void;
}

const SECTION_LABELS: Record<string, string> = {
  dashboard: 'Inicio · Panel del estudiante',
  academic: 'Estudio · Asignaturas y tareas',
  notes: 'Estudio · Biblioteca de apuntes',
  classes: 'Comunidad · Mis clases',
  calendar: 'Calendario académico',
  schedule: 'Horario semanal',
};

export function PartyQuickSwitchScreen({
  settings,
  inActiveVoice,
  voiceMuted,
  onToggleVoiceMute,
  onReturn,
}: PartyQuickSwitchScreenProps) {
  const mode =
    settings.mode ||
    (settings.neutralPreset === 'review_notes' ? 'review_notes' : 'study_summary');
  const targetSection = settings.targetSection || 'academic';
  const showBar = settings.showReturnButton !== false;
  const isNotes = mode === 'review_notes';

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Return Bar (if enabled) */}
      {showBar ? (
        <div className="ms-surface rounded-3xl px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-blue-600/12 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              {isNotes ? <FileText className="w-4 h-4" /> : <BookOpen className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                {mode === 'classroom'
                  ? 'Aula Virtual'
                  : mode === 'mystudent_section'
                  ? 'MyStudent'
                  : isNotes
                  ? 'Estudio · Apuntes de repaso'
                  : 'Estudio · Resumen de enfoque'}
              </p>
              <h1 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                {settings.customHeaderTitle?.trim() ||
                  (mode === 'classroom'
                    ? 'Classroom · Asignaturas y entregas'
                    : mode === 'mystudent_section'
                    ? SECTION_LABELS[targetSection] || 'MyStudent'
                    : isNotes
                    ? 'Síntesis y conceptos clave de repaso'
                    : 'Planificación y bloques de estudio activo')}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {inActiveVoice && (
              <button
                type="button"
                onClick={onToggleVoiceMute}
                title={voiceMuted ? 'Activar micrófono' : 'Silenciar micrófono'}
                className={`rounded-2xl px-3 py-2 min-h-[38px] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  voiceMuted
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    : 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                }`}
              >
                {voiceMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">
                  {voiceMuted ? 'Audio silenciado' : 'Audio activo'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onReturn}
              className="ms-surface-inset rounded-2xl px-4 py-2 min-h-[38px] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-blue-50/70 dark:hover:bg-slate-800/80 inline-flex items-center gap-2"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Volver</span>
              <kbd className="hidden sm:inline-block rounded-lg border border-slate-200 dark:border-slate-700 bg-white/70 dark:bg-slate-900/70 px-1.5 py-0.5 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                {settings.shortcut}
              </kbd>
            </button>
          </div>
        </div>
      ) : (
        /* Ultra-discreet bottom corner control if top strip is hidden */
        <button
          type="button"
          onClick={onReturn}
          title={`Volver (${settings.shortcut})`}
          className="fixed bottom-4 left-4 z-40 rounded-xl border border-slate-200/70 dark:border-slate-700/70 bg-white/80 dark:bg-slate-900/80 backdrop-blur px-2.5 py-1.5 text-[11px] font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1.5 shadow-sm opacity-75 hover:opacity-100 transition-opacity"
        >
          <ArrowLeft className="w-3 h-3" />
          <kbd className="font-mono">{settings.shortcut}</kbd>
        </button>
      )}

      {/* Main Credible Content */}
      {mode === 'classroom' ? (
        <ClassroomQuickSwitchView customTitle={settings.customHeaderTitle} />
      ) : mode === 'mystudent_section' ? (
        <Suspense
          fallback={<LoadingState rows={4} variant="workspace" label="Cargando sección..." />}
        >
          {targetSection === 'dashboard' && <DashboardView onNavigate={() => {}} />}
          {targetSection === 'academic' && <StudyHubView activeSubTab="academic" />}
          {targetSection === 'notes' && <StudyHubView activeSubTab="notes" />}
          {targetSection === 'classes' && <CommunityHubView activeSubTab="classes" />}
          {targetSection === 'calendar' && <CalendarHubView activeSubTab="calendar" />}
          {targetSection === 'schedule' && <CalendarHubView activeSubTab="schedule" />}
        </Suspense>
      ) : isNotes ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 ms-surface rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Método de repaso espaciado y síntesis activa
              </h2>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                Bloque 25 min
              </span>
            </div>
            <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              <p>
                1. Recuperación activa: antes de releer el temario completo, redacta de memoria los
                tres conceptos principales de la unidad y verifica dónde hay lagunas.
              </p>
              <p>
                2. Mapas de relación: conecta definiciones con ejemplos prácticos y casos de examen
                para consolidar la memoria a largo plazo.
              </p>
              <p>
                3. Repaso por intervalos: revisa las fichas de dificultad alta al finalizar la sesión
                y vuelve a evaluarlas en el siguiente bloque de estudio.
              </p>
            </div>
          </div>

          <div className="ms-surface rounded-3xl p-6 space-y-3">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Lista de verificación
            </h3>
            <ul className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>Resumir definiciones y fórmulas principales</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>Practicar ejercicios tipo examen sin apuntes</span>
              </li>
              <li className="flex items-start gap-2">
                <Clock className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <span>Revisar dudas pendientes antes del cierre</span>
              </li>
            </ul>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="ms-surface rounded-3xl p-6 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Bloque actual
            </p>
            <p className="font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              25:00 min
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sesión estándar de concentración profunda con pausa de 5 minutos.
            </p>
          </div>

          <div className="ms-surface rounded-3xl p-6 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              Objetivos de lectura
            </p>
            <p className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Repaso activo
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Lectura analítica, subrayado estructurado y comprobación de conceptos clave.
            </p>
          </div>

          <div className="ms-surface rounded-3xl p-6 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Organización semanal
            </p>
            <p className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Prioridad alta
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Mantén tus entregas al día dividiendo cada tema en tareas cortas y medibles.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
