import React from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  BellRing,
  CheckCircle2,
} from 'lucide-react';
import { useGlobalRealtime } from '../../contexts/GlobalRealtimeContext.tsx';
import { parsePathnameToTarget } from '../../lib/routing.ts';
import { GlobalModal } from '../ui/GlobalModalSystem.tsx';
import type { AnyAppRoute, UserRole } from '../../types/mystudent.ts';

export function GlobalAlertModal({
  userRole,
  onNavigate,
}: {
  userRole?: string;
  onNavigate: (route: AnyAppRoute, subTab?: string) => void;
}) {
  const { pendingAlerts, acknowledgeAlert } = useGlobalRealtime();

  const active = pendingAlerts && pendingAlerts.length > 0 ? pendingAlerts[0] : null;
  if (!active) return null;

  const isUrgent = active.priority === 'URGENT';
  const isImportant = active.priority === 'IMPORTANT';

  const handleActionLink = async () => {
    await acknowledgeAlert(active.id, 'ack');
    if (active.ctaPath) {
      const target = parsePathnameToTarget(active.ctaPath, userRole as UserRole | undefined);
      onNavigate(target.route, target.subTab);
    }
  };

  return (
    <GlobalModal
      open={Boolean(active)}
      onClose={() => {
        if (!active.requiresAck) {
          void acknowledgeAlert(active.id, 'dismiss');
        }
      }}
      layer="alert"
      role="alertdialog"
      maxWidthClass="max-w-lg"
      preventBackdropClose={active.requiresAck}
      hideHeaderClose={active.requiresAck}
      eyebrow={`${
        isUrgent ? 'Aviso urgente de administración' : isImportant ? 'Aviso importante' : 'Comunicado oficial'
      }${active.category ? ` · ${active.category}` : ''}`}
      title={active.title}
      subtitle={new Date(active.sentAt).toLocaleString('es-ES')}
      icon={
        isUrgent ? (
          <AlertOctagon className="w-5 h-5 text-rose-500" />
        ) : isImportant ? (
          <AlertTriangle className="w-5 h-5 text-amber-500" />
        ) : (
          <BellRing className="w-5 h-5" />
        )
      }
      headerActions={
        pendingAlerts.length > 1 ? (
          <span className="text-[11px] font-mono font-bold tabular-nums text-[var(--ms-text-muted)] px-2">
            1 / {pendingAlerts.length}
          </span>
        ) : undefined
      }
      footer={
        <div className="w-full flex flex-wrap items-center justify-end gap-2.5">
          {active.ctaPath && (
            <button
              type="button"
              onClick={() => void handleActionLink()}
              className="rounded-xl ms-surface px-4 py-2 text-xs font-semibold text-[var(--ms-text)] hover:border-[var(--ms-electric)] inline-flex items-center gap-1.5"
            >
              <span>{active.ctaLabel || 'Abrir sección'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => void acknowledgeAlert(active.id, 'ack')}
            className={`rounded-xl px-5 py-2 text-xs font-bold inline-flex items-center gap-1.5 shadow-sm text-white ${
              isUrgent
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'liquid-btn-primary'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{active.requiresAck ? 'Confirmar lectura' : 'Entendido'}</span>
          </button>
        </div>
      }
    >
      <div data-mystudent-alert-modal="true" className="space-y-3">
        <p className="text-sm text-[var(--ms-text-muted)] whitespace-pre-wrap leading-relaxed">
          {active.message}
        </p>
      </div>
    </GlobalModal>
  );
}
