import React from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  BellRing,
  CheckCircle2,
  X,
} from 'lucide-react';
import { useGlobalRealtime } from '../../contexts/GlobalRealtimeContext.tsx';
import { parsePathnameToTarget } from '../../lib/routing.ts';
import type { AnyAppRoute, UserRole } from '../../types/mystudent.ts';

export function GlobalAlertModal({
  userRole,
  onNavigate,
}: {
  userRole?: string;
  onNavigate: (route: AnyAppRoute, subTab?: string) => void;
}) {
  const { pendingAlerts, acknowledgeAlert } = useGlobalRealtime();

  if (!pendingAlerts || pendingAlerts.length === 0) return null;
  const active = pendingAlerts[0];

  const isUrgent = active.priority === 'URGENT';
  const isImportant = active.priority === 'IMPORTANT';

  const headerTone = isUrgent
    ? 'bg-rose-600 text-white'
    : isImportant
    ? 'bg-amber-500 text-slate-950'
    : 'bg-blue-600 text-white';

  const handleActionLink = async () => {
    await acknowledgeAlert(active.id, 'ack');
    if (active.ctaPath) {
      const target = parsePathnameToTarget(active.ctaPath, userRole as UserRole | undefined);
      onNavigate(target.route, target.subTab);
    }
  };

  return (
    <div
      data-mystudent-alert-modal="true"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="global-alert-title"
    >
      <div className="w-full max-w-lg max-h-[90dvh] flex flex-col overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl animate-fade-in">
        <div className={`px-6 py-4 flex items-center justify-between gap-3 shrink-0 ${headerTone}`}>
          <div className="flex items-center gap-2.5 min-w-0">
            {isUrgent ? (
              <AlertOctagon className="w-5 h-5 shrink-0" />
            ) : isImportant ? (
              <AlertTriangle className="w-5 h-5 shrink-0" />
            ) : (
              <BellRing className="w-5 h-5 shrink-0" />
            )}
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider opacity-90">
                {isUrgent ? 'Aviso urgente de administración' : isImportant ? 'Aviso importante' : 'Comunicado oficial'}
                {active.category ? ` · ${active.category}` : ''}
              </p>
              <p className="text-[11px] opacity-80 tabular-nums">
                {new Date(active.sentAt).toLocaleString('es-ES')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {pendingAlerts.length > 1 && (
              <span className="text-[11px] font-mono font-bold tabular-nums opacity-90">
                1 / {pendingAlerts.length}
              </span>
            )}
            {!active.requiresAck && (
              <button
                type="button"
                onClick={() => void acknowledgeAlert(active.id, 'dismiss')}
                className="rounded-xl p-1.5 hover:bg-black/15 transition-colors"
                aria-label="Cerrar aviso"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-6 space-y-4">
          <h2
            id="global-alert-title"
            className="font-display text-lg font-bold text-slate-900 dark:text-white leading-snug"
          >
            {active.title}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
            {active.message}
          </p>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            {active.ctaPath && (
              <button
                type="button"
                onClick={() => void handleActionLink()}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 inline-flex items-center gap-1.5"
              >
                <span>{active.ctaLabel || 'Abrir sección'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => void acknowledgeAlert(active.id, 'ack')}
              className={`rounded-xl px-5 py-2.5 text-xs font-bold inline-flex items-center gap-1.5 shadow-sm ${
                isUrgent
                  ? 'bg-rose-600 hover:bg-rose-700 text-white'
                  : 'bg-blue-600 hover:bg-blue-700 text-white'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{active.requiresAck ? 'Confirmar lectura' : 'Entendido'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
