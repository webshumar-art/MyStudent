import { useEffect, useState } from 'react';
import { Cookie, Settings, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { GlobalModal } from '../ui/GlobalModalSystem.tsx';

export const COOKIE_CONSENT_STORAGE_KEY = 'mystudent_cookie_consent';

export interface CookieConsentState {
  necessary: boolean;
  analytics: boolean;
  preferences: boolean;
  clientConsentId: string;
  policyVersion: string;
}

export function getLocalCookieConsent(): CookieConsentState | null {
  try {
    const raw = localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function CookieConsentBanner({
  onOpenLegalDoc,
}: {
  onOpenLegalDoc?: (slug: string) => void;
}) {
  const [consent, setConsent] = useState<CookieConsentState | null>(() => getLocalCookieConsent());
  const [showPreferencesModal, setShowPreferencesModal] = useState(false);
  const [analyticsChecked, setAnalyticsChecked] = useState(false);
  const [preferencesChecked, setPreferencesChecked] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const handler = (evt: Event) => {
      const custom = evt as CustomEvent<CookieConsentState>;
      if (custom.detail) {
        setConsent(custom.detail);
        setAnalyticsChecked(custom.detail.analytics);
        setPreferencesChecked(custom.detail.preferences);
      }
    };
    window.addEventListener('mystudent:cookie-consent-updated', handler as EventListener);
    return () =>
      window.removeEventListener('mystudent:cookie-consent-updated', handler as EventListener);
  }, []);

  const saveConsent = async (analytics: boolean, preferences: boolean) => {
    setSaving(true);
    const clientConsentId =
      consent?.clientConsentId ||
      `c-${Math.random().toString(36).substring(2, 12)}-${Date.now()}`;
    const next: CookieConsentState = {
      necessary: true,
      analytics,
      preferences,
      clientConsentId,
      policyVersion: '0.1-borrador',
    };

    try {
      localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, JSON.stringify(next));
      setConsent(next);
      setShowPreferencesModal(false);

      window.dispatchEvent(
        new CustomEvent('mystudent:cookie-consent-updated', { detail: next })
      );

      await apiFetch('/api/legal/cookies', {
        method: 'POST',
        body: JSON.stringify(next),
      });
    } catch {
      // Local storage already saved
    } finally {
      setSaving(false);
    }
  };

  if (consent && !showPreferencesModal) {
    return null;
  }

  return (
    <>
      {!consent && (
        <div className="fixed bottom-0 inset-x-0 z-50 p-4 sm:p-6 ms-spotlight-glass border-x-0 border-b-0 text-slate-900 dark:text-slate-100">
          <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 max-w-3xl">
              <div className="w-9 h-9 rounded-xl bg-blue-600/12 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 mt-0.5">
                <Cookie className="w-5 h-5" />
              </div>
              <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 space-y-1">
                <p className="font-semibold text-slate-900 dark:text-white">
                  Privacidad y Cookies en MyStudent · Compromiso de transparencia
                </p>
                <p className="text-slate-600 dark:text-slate-400 text-xs">
                  Utilizamos cookies estrictamente necesarias para autenticación y seguridad.{' '}
                  <strong className="text-slate-800 dark:text-slate-200">No utilizamos publicidad comportamental ni rastreo comercial</strong>. La
                  telemetría analítica opcional permanece bloqueada hasta que otorgas tu
                  consentimiento. Consulta nuestra{' '}
                  <button
                    type="button"
                    onClick={() => onOpenLegalDoc?.('politica-de-cookies')}
                    className="text-blue-600 dark:text-blue-400 hover:underline inline font-medium"
                  >
                    Política de Cookies
                  </button>{' '}
                  y{' '}
                  <button
                    type="button"
                    onClick={() => onOpenLegalDoc?.('politica-de-privacidad')}
                    className="text-blue-600 dark:text-blue-400 hover:underline inline font-medium"
                  >
                    Política de Privacidad
                  </button>
                  .
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto shrink-0">
              <button
                type="button"
                onClick={() => setShowPreferencesModal(true)}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-xl ms-surface-inset px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Configurar</span>
              </button>
              <button
                type="button"
                onClick={() => saveConsent(false, false)}
                disabled={saving}
                className="flex-1 sm:flex-initial rounded-xl ms-surface-inset px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 transition-colors disabled:opacity-60"
              >
                Solo necesarias
              </button>
              <button
                type="button"
                onClick={() => saveConsent(true, true)}
                disabled={saving}
                className="w-full sm:w-auto rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors disabled:opacity-60"
              >
                Aceptar todas
              </button>
            </div>
          </div>
        </div>
      )}

      <GlobalModal
        open={showPreferencesModal}
        onClose={() => setShowPreferencesModal(false)}
        maxWidthClass="max-w-lg"
        eyebrow="Privacidad y control"
        title="Configuración de cookies y seguimiento"
        subtitle="Controla qué tecnologías opcionales autorizas en tu navegador."
        icon={<ShieldCheck className="w-5 h-5" />}
        footer={
          <div className="w-full flex flex-col sm:flex-row items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => saveConsent(false, preferencesChecked)}
              disabled={saving}
              className="w-full sm:w-auto rounded-xl ms-surface px-3.5 py-2 text-xs font-medium text-[var(--ms-text)] transition-colors"
            >
              Rechazar opcionales
            </button>
            <button
              type="button"
              onClick={() => saveConsent(analyticsChecked, preferencesChecked)}
              disabled={saving}
              className="w-full sm:w-auto rounded-xl liquid-btn-primary px-4 py-2 text-xs font-semibold text-white transition-colors"
            >
              Guardar mis preferencias
            </button>
          </div>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="rounded-2xl ms-surface-inset p-3.5 flex items-start justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-[var(--ms-text)]">
                  Estrictamente necesarias
                </span>
                <span className="text-[10px] font-mono text-[var(--ms-text-muted)] uppercase">
                  · Obligatorias
                </span>
              </div>
              <p className="text-[var(--ms-text-muted)] text-[11px] leading-relaxed">
                Mantienen tu sesión activa mediante tokens seguros, protegen contra ataques
                CSRF y guardan tu elección de consentimiento. No se pueden desactivar.
              </p>
            </div>
            <input
              type="checkbox"
              checked
              disabled
              className="mt-1 h-4 w-4 rounded text-blue-600 opacity-60 cursor-not-allowed"
            />
          </div>

          <label className="rounded-2xl ms-surface p-3.5 flex items-start justify-between gap-3 cursor-pointer">
            <div className="space-y-0.5">
              <span className="font-semibold text-[var(--ms-text)]">
                Preferencias de interfaz
              </span>
              <p className="text-[var(--ms-text-muted)] text-[11px] leading-relaxed">
                Recuerdan el modo oscuro/claro y el idioma preferido de la plataforma entre sesiones.
              </p>
            </div>
            <input
              type="checkbox"
              checked={preferencesChecked}
              onChange={(e) => setPreferencesChecked(e.target.checked)}
              className="mt-1 h-4 w-4 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
            />
          </label>

          <label className="rounded-2xl ms-surface p-3.5 flex items-start justify-between gap-3 cursor-pointer">
            <div className="space-y-0.5">
              <span className="font-semibold text-[var(--ms-text)]">
                Analítica y rendimiento opcional
              </span>
              <p className="text-[var(--ms-text-muted)] text-[11px] leading-relaxed">
                Permite evaluar el rendimiento técnico y uso general sin identificadores
                personales. <strong>No recopila perfiles publicitarios ni datos de asignaturas</strong>.
              </p>
            </div>
            <input
              type="checkbox"
              checked={analyticsChecked}
              onChange={(e) => setAnalyticsChecked(e.target.checked)}
              className="mt-1 h-4 w-4 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
            />
          </label>
        </div>
      </GlobalModal>
    </>
  );
}
